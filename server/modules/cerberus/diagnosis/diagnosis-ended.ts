/**
 * Who hears that a diagnosis ended: the fix pipeline (`fix/fix-pipeline.service.ts`), which plans the trouble again so a
 * size is acted on at once. `conclude` (`diagnosis.service.ts`, which re-exports `onDiagnosisEnded`) tells the listeners
 * after the outcome is stored, each in its own try: one that throws never keeps the next from hearing, nor the diagnosis
 * from ending.
 */

type DiagnosisEndedListener = (node: string, check: string) => void;

const listeners = new Set<DiagnosisEndedListener>();

/** Tells `listener` of every diagnosis that ends from now on; answers the function that stops telling it. */
export function onDiagnosisEnded(listener: DiagnosisEndedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Tells every listener that the diagnosis of `check` on `node` ended, its outcome stored. */
export function tellEnded(node: string, check: string): void {
  for (const listener of [...listeners]) {
    try {
      listener(node, check);
    } catch (error) {
      console.error(
        `[Cerberus] a listener of the end of a diagnosis of ${node}/${check} failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
}
