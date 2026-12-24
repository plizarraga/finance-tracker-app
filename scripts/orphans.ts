/**
 * Los `workerd` de este checkout que se quedaron sin padre, en la salida de `ps -axo pid=,ppid=,command=`.
 * Los worktrees viven dentro del checkout principal: por eso se compara hasta `node_modules`, no solo la carpeta.
 */
export function orphansOf(processes: string, root: string): number[] {
  return processes.split("\n").flatMap((line) => {
    const [, pid, parent, command] = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line) ?? [];
    const isOurs = command?.startsWith(`${root}/node_modules/`) && command.includes("/bin/workerd");
    return parent === "1" && isOurs ? [Number(pid)] : [];
  });
}
