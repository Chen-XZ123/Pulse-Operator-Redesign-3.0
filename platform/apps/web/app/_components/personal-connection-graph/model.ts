/** Only public display fields. Callers must supply an already authorized projection. */
export interface ConnectionPerson {
  readonly id: string;
  readonly name: string;
}

export interface PersonalConnectionView {
  readonly self: ConnectionPerson | null;
  readonly direct: readonly ConnectionPerson[];
  /** Only groups whose source is a direct contact are used. Never traversed recursively. */
  readonly secondDegree: readonly {
    readonly sourceId: string;
    readonly people: readonly ConnectionPerson[];
  }[];
}

export interface ConnectionGraphModel {
  readonly selfId: string | null;
  readonly people: ReadonlyMap<string, ConnectionPerson>;
  readonly directIds: ReadonlySet<string>;
  readonly groups: ReadonlyMap<string, readonly string[]>;
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

export function normalizeConnections(
  view: PersonalConnectionView,
): ConnectionGraphModel {
  const people = new Map<string, ConnectionPerson>();
  const directIds = new Set<string>();
  const groups = new Map<string, string[]>();
  if (!view.self) return { selfId: null, people, directIds, groups };
  const add = (person: ConnectionPerson) => {
    if (!people.has(person.id))
      people.set(person.id, { id: person.id, name: person.name });
  };
  add(view.self);
  for (const person of view.direct) {
    if (person.id === view.self.id) continue;
    add(person);
    directIds.add(person.id);
  }
  for (const group of view.secondDegree) {
    if (!directIds.has(group.sourceId)) continue;
    const ids = new Set(groups.get(group.sourceId));
    for (const person of group.people) {
      if (person.id === group.sourceId || person.id === view.self.id) continue;
      add(person);
      ids.add(person.id);
    }
    if (ids.size) groups.set(group.sourceId, [...ids].sort(compare));
  }
  return { selfId: view.self.id, people, directIds, groups };
}

export function validExpanded(
  model: ConnectionGraphModel,
  expanded: readonly string[],
) {
  return [...new Set(expanded)]
    .filter((id) => model.groups.has(id))
    .sort(compare);
}

export function allGroupsExpanded(
  model: ConnectionGraphModel,
  expanded: readonly string[],
) {
  return (
    model.groups.size > 0 &&
    validExpanded(model, expanded).length === model.groups.size
  );
}

export function toggleAllGroups(
  model: ConnectionGraphModel,
  expanded: readonly string[],
) {
  return allGroupsExpanded(model, expanded)
    ? []
    : [...model.groups.keys()].sort(compare);
}

export function visibleConnections(
  model: ConnectionGraphModel,
  expanded: readonly string[],
) {
  const ids = new Set<string>();
  const edges = new Map<
    string,
    { id: string; source: string; target: string }
  >();
  const edge = (a: string, b: string) => {
    if (a === b) return;
    const [source, target] = [a, b].sort(compare) as [string, string];
    // JSON tuples are collision-free even when IDs contain separators.
    const id = JSON.stringify([source, target]);
    edges.set(id, { id, source, target });
  };
  if (model.selfId !== null) {
    ids.add(model.selfId);
    for (const id of model.directIds) {
      ids.add(id);
      edge(model.selfId, id);
    }
    for (const source of validExpanded(model, expanded)) {
      for (const target of model.groups.get(source) ?? []) {
        ids.add(target);
        edge(source, target);
      }
    }
  }
  return {
    people: [...ids].sort(compare).map((id) => model.people.get(id)!),
    edges: [...edges.values()].sort((a, b) => compare(a.id, b.id)),
  };
}
