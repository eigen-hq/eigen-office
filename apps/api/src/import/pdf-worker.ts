import { parentPort } from 'node:worker_threads';
import { toWorkerError, type FromPdfWorker, type ToPdfWorker } from './pdf-jobs';
import { drawPdfPage, readPdfText } from './pdf-text';

/*
 * The PDF worker (`pdf-jobs.ts` starts one per PDF): reads the PDF it is sent and answers with
 * plain data – its text, or one page drawn.
 */

const port = parentPort;
if (!port) throw new Error('pdf-worker.ts runs as a worker thread only');

const send = (message: FromPdfWorker) => port.postMessage(message);

port.on('message', (message: ToPdfWorker) => {
  void run(message).then(
    (result) => send({ type: 'done', result }),
    (error: unknown) => send({ type: 'error', error: toWorkerError(error) }),
  );
});

function run(task: ToPdfWorker) {
  if (task.kind === 'text')
    return readPdfText(task.bytes, (pages) => send({ type: 'opened', pages }));
  return drawPdfPage(task.bytes, task.page ?? 1, task.width ?? 1280);
}
