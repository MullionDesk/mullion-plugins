// Where a run's output is shown from: the copy kept here (`src`, made when the run finished -- see keepOutputs). A kept output
// needs no ComfyUI to be seen. (Where there is only ComfyUI's own file, the one who shows it asks comfy:run's viewUrl: the
// plugin never names the server's routes itself.)
export const resultAddress = (one) => (one && one.src) || "";
