import type { ProjectionInvalidationV1 } from "./projection-invalidation.ts";

export type ProjectionInvalidationListener = (
  invalidation: Readonly<ProjectionInvalidationV1>,
) => void | Promise<void>;

export interface ProjectionInvalidationSubscription {
  readonly close: () => Promise<void>;
}

export interface ProjectionInvalidationPublisher {
  readonly publish: (
    invalidation: Readonly<ProjectionInvalidationV1>,
  ) => Promise<void>;
}

export interface ProjectionInvalidationSubscriber {
  readonly subscribe: (
    listener: ProjectionInvalidationListener,
    on_disconnect: () => void,
  ) => Promise<ProjectionInvalidationSubscription>;
}
