/** Lo que se pregunta antes de archivar una cuenta o una categoría. */
export const archiveQuestion = (name: string) => ({
  title: `¿Archivar «${name}»?`,
  consequence: "Ya no la puedes elegir al registrar. Sus movimientos se conservan.",
});
