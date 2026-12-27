"use client";

import type { SurveyDefinition } from "@classroom-tool/api-client";
import { useEffect, useRef, useState } from "react";

import { useI18n } from "../_components/i18n";
import { Button, Notice } from "../_components/ui";
import { listSurveyTemplates } from "./operator-client";
import {
  LibraryArchiveGroupSelect,
  LibraryArchiveGroupError,
  useLibraryArchiveGroups,
} from "./library-archive-groups";
import styles from "./operator.module.css";

export function ActivityTemplatePicker({
  courseId,
  disabled = false,
  id,
  libraryVersion,
  onSelectionChange,
  selectedTemplate,
  onOpenTemplates,
}: {
  readonly onOpenTemplates?: (() => void) | undefined;
  readonly courseId: string;
  readonly disabled?: boolean;
  readonly id: string;
  readonly libraryVersion: number;
  readonly onSelectionChange: (template: SurveyDefinition | undefined) => void;
  readonly selectedTemplate: SurveyDefinition | undefined;
}) {
  const { t } = useI18n();
  const [groupFilter, setGroupFilter] = useState("all");
  const grouping = useLibraryArchiveGroups(courseId);
  useEffect(() => setGroupFilter("all"), [courseId]);
  const [templates, setTemplates] = useState<readonly SurveyDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const [retryVersion, setRetryVersion] = useState(0);
  const onSelectionChangeRef = useRef(onSelectionChange);
  const selectedTemplateRef = useRef(selectedTemplate);
  onSelectionChangeRef.current = onSelectionChange;
  selectedTemplateRef.current = selectedTemplate;

  useEffect(() => {
    const currentGeneration = ++generation.current;
    setTemplates([]);
    setLoading(true);
    setFailed(false);
    if (selectedTemplateRef.current?.course_id !== courseId) {
      onSelectionChangeRef.current(undefined);
    }
    void listSurveyTemplates(courseId)
      .then((result) => {
        if (generation.current !== currentGeneration) return;
        const nextTemplates = result.surveys.filter(
          (definition) => definition.preset_kind === null,
        );
        setTemplates(nextTemplates);
        const selected = selectedTemplateRef.current;
        if (selected?.course_id === courseId) {
          const refreshed = nextTemplates.find(
            (template) =>
              template.survey_definition_id === selected.survey_definition_id,
          );
          // Listing the same saved version must not apply its defaults again
          // over an activity mode the teacher has already started editing.
          if (!refreshed || refreshed.version !== selected.version)
            onSelectionChangeRef.current(refreshed);
        }
      })
      .catch(() => {
        if (generation.current === currentGeneration) setFailed(true);
      })
      .finally(() => {
        if (generation.current === currentGeneration) setLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [courseId, libraryVersion, retryVersion]);

  const helpId = `${id}-help`;
  return (
    <div className={styles.surveyEditor}>
      <LibraryArchiveGroupSelect
        id={`${id}-session`}
        groups={grouping.groups}
        filter
        disabled={disabled || grouping.state !== "ready"}
        value={groupFilter}
        onChange={(value) => {
          setGroupFilter(value);
          onSelectionChange(undefined);
        }}
      />
      {grouping.state === "error" ? (
        <LibraryArchiveGroupError retry={grouping.retry} />
      ) : null}
      <label htmlFor={id}>{t("operator.template.activitySelector")}</label>
      <select
        aria-describedby={helpId}
        disabled={disabled || loading || failed}
        id={id}
        onChange={(event) => {
          const next = templates.find(
            (template) => template.survey_definition_id === event.target.value,
          );
          onSelectionChange(next);
        }}
        value={selectedTemplate?.survey_definition_id ?? ""}
      >
        <option value="">
          {t("operator.template.chooseActivityTemplate")}
        </option>
        {templates
          .filter(
            (template) =>
              groupFilter === "all" ||
              (template.teaching_group_id ?? "") === groupFilter,
          )
          .map((template) => (
            <option
              key={template.survey_definition_id}
              value={template.survey_definition_id}
            >
              {template.title} ·{" "}
              {grouping.groups.find(
                (group) =>
                  group.teaching_group_id === template.teaching_group_id,
              )?.display_name ?? t("libraryArchive.ungrouped")}
            </option>
          ))}
      </select>
      <p id={helpId}>{t("operator.template.activitySelectorHelp")}</p>
      {failed ? (
        <Notice announce tone="error">
          {t("operator.template.loadFailure")}{" "}
          <Button
            disabled={disabled}
            variant="secondary"
            onClick={() => setRetryVersion((value) => value + 1)}
          >
            {t("operator.template.retryLoading")}
          </Button>
        </Notice>
      ) : null}
      {!loading && !failed && templates.length === 0 ? (
        <p>{t("operator.template.empty")}</p>
      ) : null}
      {onOpenTemplates ? (
        <Button
          disabled={disabled}
          variant="secondary"
          onClick={onOpenTemplates}
        >
          {t("operator.template.openLibrary")}
        </Button>
      ) : null}
      {selectedTemplate ? (
        <ActivityTemplatePreview template={selectedTemplate} />
      ) : null}
    </div>
  );
}

export function ActivityTemplatePreview({
  template,
}: {
  readonly template: SurveyDefinition;
}) {
  const { t } = useI18n();
  return (
    <section
      aria-label={t("operator.template.questionPreview")}
      className={styles.templatePreview}
    >
      <p>
        <strong>{t("operator.template.currentTemplate")}</strong>{" "}
        {template.title}
      </p>
      <p>
        <strong>{t("operator.template.questionPreview")}</strong>
      </p>
      <ol>
        {template.questions.map((question) => (
          <li key={question.question_id}>{question.prompt}</li>
        ))}
      </ol>
    </section>
  );
}
