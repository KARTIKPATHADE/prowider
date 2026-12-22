import { connection, NextRequest } from 'next/server';
import { getDb } from '@/lib/db';

const POLL_INTERVAL_MS = 750;
const HEARTBEAT_INTERVAL_MS = 15_000;
const MAX_STREAM_DURATION_MS = 55_000;

export async function GET(request: NextRequest) {
  await connection();
  const db = getDb();
  const encoder = new TextEncoder();

  const lastEventHeader = request.headers.get('last-event-id');
  const sinceParam = request.nextUrl.searchParams.get('sinceId');
  let cursor = Number(lastEventHeader ?? sinceParam ?? '');

  if (!Number.isFinite(cursor) || cursor < 0) {
    const latest = await db.realtimeEvent.findFirst({
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    cursor = latest?.id ?? 0;
  }

  let closed = false;
  const startedAt = Date.now();
  let lastHeartbeatAt = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => {
        if (!closed) {
          controller.enqueue(encoder.encode(chunk));
        }
      };

      const closeStream = () => {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      };

      request.signal.addEventListener('abort', closeStream);

      send(`event: ready\ndata: ${JSON.stringify({ cursor, connectedAt: new Date().toISOString() })}\n\n`);

      try {
        while (!closed && !request.signal.aborted) {
          if (Date.now() - startedAt >= MAX_STREAM_DURATION_MS) {
            send(`event: reconnect\ndata: ${JSON.stringify({ cursor })}\n\n`);
            closeStream();
            break;
          }

          const events = await db.realtimeEvent.findMany({
            where: { id: { gt: cursor } },
            orderBy: { id: 'asc' },
            take: 50,
          });

          for (const ev of events) {
            cursor = ev.id;
            const payload = JSON.stringify({
              id: ev.id,
              eventType: ev.eventType,
              providerIds: ev.providerIds,
              summary: ev.summary,
              payload: ev.payload,
              createdAt: ev.createdAt.toISOString(),
            });
            send(`id: ${ev.id}\nevent: ${ev.eventType}\ndata: ${payload}\n\n`);
            lastHeartbeatAt = Date.now();
          }

          if (Date.now() - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
            send(`: ping ${Date.now()}\n\n`);
            lastHeartbeatAt = Date.now();
          }

          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        }
      } catch {
        closeStream();
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
