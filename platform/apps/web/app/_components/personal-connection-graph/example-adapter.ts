import type { PersonalConnectionView } from "./model";

/** Example caller shape only: not an API contract or a persistence schema. */
interface AuthorizedDisplayExample {
  readonly viewer: {
    readonly personId: string;
    readonly publicName: string;
  } | null;
  readonly contacts: readonly {
    readonly personId: string;
    readonly publicName: string;
    readonly visiblePeople: readonly {
      readonly personId: string;
      readonly publicName: string;
    }[];
  }[];
}

/** Pass only a projection already authorized by the caller. This does no authorization. */
export function adaptAuthorizedDisplayExample(
  input: AuthorizedDisplayExample,
): PersonalConnectionView {
  const person = (value: {
    readonly personId: string;
    readonly publicName: string;
  }) => ({ id: value.personId, name: value.publicName });
  return {
    self: input.viewer ? person(input.viewer) : null,
    direct: input.contacts.map(person),
    secondDegree: input.contacts.map((contact) => ({
      sourceId: contact.personId,
      people: contact.visiblePeople.map(person),
    })),
  };
}
