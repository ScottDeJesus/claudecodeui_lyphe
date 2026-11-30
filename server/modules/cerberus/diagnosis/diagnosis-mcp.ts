import crypto from 'node:crypto';

import { createSdkMcpServer, type SdkMcpToolDefinition } from '@anthropic-ai/claude-agent-sdk';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type Request, type Response, type Router } from 'express';

import { DIAGNOSIS_MCP_SERVER_NAME } from './diagnosis-tools.js';

/**
 * The six diagnosis tools served over MCP's streamable HTTP for a diagnosis in Code Mode, whose `cm` script reaches them
 * through the house's server rather than in-process. The SAME definitions and handlers the in-process launch holds, so
 * every call still writes its step and `submit_diagnosis` still ends the diagnosis.
 *
 * THE GATE IS THIS FILE'S, not the user-token's (the caller is a CLI child holding no user token): a request from
 * anywhere but loopback is a 404; a diagnosis id not being served now is a 404; a bearer other than the secret minted
 * for that diagnosis is a 401. A diagnosis is served from `serveDiagnosisTools` until its `close`, which the agent
 * calls when its run ends. Stateless: each POST gets its own MCP server over the one tool list, so what the tools hold
 * (the one accepted submission) is the diagnosis's, not the request's.
 *
 * Mounted by `server/index.ts` at `MCP_MOUNT`, outside `authenticateToken`; consumed by `diagnosis-code-mode.ts`.
 */

/** Where `server/index.ts` mounts `createDiagnosisMcpRouter`. */
export const MCP_MOUNT = '/internal/cerberus/diagnoses';

/** The API's own port, read as `server/index.ts` reads it, so the URL handed to the house reaches this process. */
const DEFAULT_SERVER_PORT = '3001';

/** The remote addresses a request may come from: this host alone. */
const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

const BEARER_PREFIX = 'Bearer ';

/** 256 bits: the secret is the whole credential. */
const SECRET_BYTES = 32;

/** JSON-RPC's code for a request the server refuses before reading it. */
const REFUSED_RPC_CODE = -32001;

type ServedDiagnosis = { secret: Buffer; tools: Array<SdkMcpToolDefinition<any>> };

export type DiagnosisToolServers = {
  [DIAGNOSIS_MCP_SERVER_NAME]: { type: 'http'; url: string; headers: { Authorization: string } };
};

/** The diagnoses served now, by id. In this process's memory only: a restart ends every diagnosis it ran. */
const served = new Map<string, ServedDiagnosis>();

/**
 * Serve `tools` for `diagnosisId` under a freshly minted secret. Answers the servers map handed to the house and the
 * `close` that stops serving (a later serve of the same id is not closed by an earlier `close`).
 */
export function serveDiagnosisTools(
  diagnosisId: string,
  tools: Array<SdkMcpToolDefinition<any>>
): { servers: DiagnosisToolServers; close: () => void } {
  const secret = crypto.randomBytes(SECRET_BYTES).toString('hex');
  const entry: ServedDiagnosis = { secret: Buffer.from(secret), tools };
  served.set(diagnosisId, entry);
  const port = Number.parseInt(process.env.SERVER_PORT || DEFAULT_SERVER_PORT, 10);
  const url = `http://127.0.0.1:${port}${MCP_MOUNT}/${encodeURIComponent(diagnosisId)}/mcp`;
  return {
    servers: { [DIAGNOSIS_MCP_SERVER_NAME]: { type: 'http', url, headers: { Authorization: `${BEARER_PREFIX}${secret}` } } },
    close: () => {
      if (served.get(diagnosisId) === entry) served.delete(diagnosisId);
    },
  };
}

/** `POST /:id/mcp`, MCP over streamable HTTP; any other method on it is a 405. */
export function createDiagnosisMcpRouter(): Router {
  const router = express.Router();
  router.post('/:id/mcp', (request, response) => {
    void answerMcp(request, response);
  });
  router.all('/:id/mcp', (_request, response) => {
    response.status(405).set('Allow', 'POST').json(refusal('Only POST is served here.'));
  });
  return router;
}

async function answerMcp(request: Request, response: Response): Promise<void> {
  if (!LOOPBACK_ADDRESSES.has(request.socket.remoteAddress ?? '')) {
    response.status(404).end();
    return;
  }
  const diagnosisId = String(request.params.id);
  const entry = served.get(diagnosisId);
  if (!entry) {
    response.status(404).json(refusal('No diagnosis is running under that id.'));
    return;
  }
  if (!holdsSecret(request.headers.authorization, entry.secret)) {
    response.status(401).json(refusal("That is not this diagnosis's secret."));
    return;
  }
  const server = createSdkMcpServer({ name: DIAGNOSIS_MCP_SERVER_NAME, tools: entry.tools }).instance;
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  response.on('close', () => {
    transport.close().catch((error: unknown) => logFault(diagnosisId, 'closing its transport', error));
    server.close().catch((error: unknown) => logFault(diagnosisId, 'closing its server', error));
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(request, response, request.body);
  } catch (error) {
    logFault(diagnosisId, 'answering a request', error);
    if (!response.headersSent) response.status(500).json(refusal('The diagnosis tools could not answer.'));
  }
}

/** A constant-time comparison of the offered bearer with the minted secret. */
function holdsSecret(header: string | undefined, secret: Buffer): boolean {
  if (!header?.startsWith(BEARER_PREFIX)) return false;
  const offered = Buffer.from(header.slice(BEARER_PREFIX.length));
  return offered.length === secret.length && crypto.timingSafeEqual(offered, secret);
}

function refusal(message: string): { jsonrpc: '2.0'; error: { code: number; message: string }; id: null } {
  return { jsonrpc: '2.0', error: { code: REFUSED_RPC_CODE, message }, id: null };
}

function logFault(diagnosisId: string, doing: string, error: unknown): void {
  console.error(`[Cerberus] diagnosis ${diagnosisId}'s MCP route failed ${doing}: ${error instanceof Error ? error.message : String(error)}`);
}
