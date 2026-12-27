"use client";

import { useI18n } from "../_components/i18n";
import { Button } from "../_components/ui";
import styles from "./long-term-activities.module.css";

export function LongTermActivities({
  onDiscussions,
  onNetworking,
}: {
  onDiscussions: () => void;
  onNetworking: () => void;
}) {
  const { locale } = useI18n();
  const zh = locale === "zh-CN";
  return (
    <section
      className={styles.page}
      aria-label={zh ? "长期活动管理" : "Ongoing activities"}
    >
      <header>
        <div>
          <h1 id="operator-selected-workspace-heading" tabIndex={-1}>
            {zh ? "长期活动管理" : "Ongoing activities"}
          </h1>
          <p>
            {zh
              ? "集中管理跨课程的常驻活动。"
              : "Manage ongoing activities shared across courses."}
          </p>
        </div>
      </header>
      {
        <article className={styles.card}>
          <h2>{zh ? "讨论与答疑" : "Discussion & questions"}</h2>
          <p>
            {zh
              ? "按课堂管理讨论，跟进问题与回答。"
              : "Manage discussions by class and follow questions and answers."}
          </p>
          <Button variant="secondary" onClick={onDiscussions}>
            {zh ? "进入讨论与答疑" : "Open discussions"}
          </Button>
        </article>
      }
      <article className={styles.card}>
        <div className={styles.cardHeading}>
          <h2>Speed Networking</h2>
        </div>
        <p>
          {zh
            ? "面向所有课程学生的常驻交流活动，学生从活动大厅进入。"
            : "An ongoing networking activity for students across all courses, accessible from the activity hall."}
        </p>
        <dl>
          <div>
            <dt>{zh ? "参与范围" : "Scope"}</dt>
            <dd>{zh ? "所有课程共用" : "Shared across all courses"}</dd>
          </div>
          <div>
            <dt>{zh ? "学生入口" : "Student entry"}</dt>
            <dd>{zh ? "活动大厅" : "Activity hall"}</dd>
          </div>
        </dl>
        <Button variant="secondary" onClick={onNetworking}>
          {zh ? "管理活动" : "Manage activity"}
        </Button>
      </article>
    </section>
  );
}
