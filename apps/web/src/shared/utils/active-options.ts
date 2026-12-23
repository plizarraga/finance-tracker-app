type Item = { id: string; name: string; archived: boolean };

/** Lo que se puede elegir. Lo archivado, solo si es lo que ya tenía (`current`). */
export const activeOptions = (items: readonly Item[], current?: string | null) =>
  items
    .filter(({ id, archived }) => !archived || id === current)
    .map(({ id, name, archived }) => ({
      value: id,
      label: archived ? `${name} (archivada)` : name,
    }));
