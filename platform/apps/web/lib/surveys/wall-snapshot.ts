/** Metadata only: retain this watermark when clearing rendered card bodies. */
export type SurveyResultStamp = {
  readonly version: number;
  readonly state_version?: number;
  readonly wall?: { readonly revision: number; readonly frame: number };
};

export function isOlderSurveyResult(
  previous: SurveyResultStamp | undefined,
  next: SurveyResultStamp,
): boolean {
  if (!previous) return false;
  if (
    next.version < previous.version ||
    (next.state_version ?? 0) < (previous.state_version ?? 0)
  )
    return true;
  if (!next.wall || !previous.wall) return false;
  return (
    next.wall.revision < previous.wall.revision ||
    (next.wall.revision === previous.wall.revision &&
      next.wall.frame < previous.wall.frame)
  );
}

export function surveyResultStamp(value: SurveyResultStamp): SurveyResultStamp {
  return {
    version: value.version,
    ...(value.state_version === undefined
      ? {}
      : { state_version: value.state_version }),
    ...(value.wall
      ? { wall: { revision: value.wall.revision, frame: value.wall.frame } }
      : {}),
  };
}
