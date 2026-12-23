/** Le da a la persona un archivo que ya está en la app, como cualquier descarga del navegador. */
export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // Safari lee el archivo después del clic: soltarlo enseguida cancela la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
