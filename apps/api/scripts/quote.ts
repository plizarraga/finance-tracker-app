/** Un texto como literal de SQL. */
export const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;
