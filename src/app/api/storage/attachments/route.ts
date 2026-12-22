import { connection, NextRequest, NextResponse } from 'next/server';
import {
  deleteAttachment,
  downloadAttachmentBytes,
  getAttachmentPresignedUrl,
  listAttachments,
  uploadRequirementAttachment,
} from '@/lib/neon-storage';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function isValidKey(key: string | null): key is string {
  return Boolean(key && /^[a-zA-Z0-9._/-]{1,512}$/.test(key) && !key.includes('..'));
}

export async function GET(request: NextRequest) {
  await connection();
  const key = request.nextUrl.searchParams.get('key');
  const download = request.nextUrl.searchParams.get('download') === '1';

  try {
    if (key) {
      if (!isValidKey(key)) {
        return NextResponse.json({ ok: false, error: 'Invalid object key.' }, { status: 400 });
      }
      if (download) {
        const { bytes, contentType } = await downloadAttachmentBytes(key);
        return new Response(Buffer.from(bytes), {
          status: 200,
          headers: {
            'Content-Type': contentType ?? 'application/octet-stream',
            'Cache-Control': 'no-store',
          },
        });
      }
      const presignedUrl = await getAttachmentPresignedUrl(key);
      return NextResponse.json(
        { ok: true, key, presignedUrl },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const prefix = request.nextUrl.searchParams.get('prefix') ?? 'enquiries/';
    const listed = await listAttachments(prefix);
    return NextResponse.json(
      {
        ok: true,
        bucket: 'uploads',
        items: listed.items,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Object storage operation failed.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const contentTypeHeader = request.headers.get('content-type') ?? '';
    let fileName = 'requirement.txt';
    let fileContentType = 'text/plain; charset=utf-8';
    let bodyBuffer: Buffer;

    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await request.formData();
      const uploaded = formData.get('file');
      if (!(uploaded instanceof File)) {
        return NextResponse.json(
          { ok: false, error: 'Missing file field in multipart upload.' },
          { status: 400 }
        );
      }
      if (uploaded.size === 0 || uploaded.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { ok: false, error: 'File must be between 1 byte and 5 MB.' },
          { status: 400 }
        );
      }
      fileName = uploaded.name || 'attachment.bin';
      fileContentType = uploaded.type || 'application/octet-stream';
      bodyBuffer = Buffer.from(await uploaded.arrayBuffer());
    } else {
      const json = (await request.json()) as {
        fileName?: string;
        contentType?: string;
        content?: string;
      };
      if (!json.content || typeof json.content !== 'string') {
        return NextResponse.json(
          { ok: false, error: 'Provide either multipart file or JSON { fileName, content }.' },
          { status: 400 }
        );
      }
      fileName = json.fileName ?? 'requirement.txt';
      fileContentType = json.contentType ?? 'text/plain; charset=utf-8';
      bodyBuffer = Buffer.from(json.content, 'utf8');
      if (bodyBuffer.byteLength === 0 || bodyBuffer.byteLength > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { ok: false, error: 'Payload must be between 1 byte and 5 MB.' },
          { status: 400 }
        );
      }
    }

    const uploaded = await uploadRequirementAttachment({
      fileName,
      contentType: fileContentType,
      body: bodyBuffer,
    });

    return NextResponse.json(
      {
        ok: true,
        bucket: 'uploads',
        key: uploaded.key,
        presignedUrl: uploaded.presignedUrl,
        sizeBytes: bodyBuffer.byteLength,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to upload attachment.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const key = request.nextUrl.searchParams.get('key');
  if (!isValidKey(key)) {
    return NextResponse.json({ ok: false, error: 'Invalid object key.' }, { status: 400 });
  }
  try {
    await deleteAttachment(key);
    return NextResponse.json({ ok: true, deleted: key });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : 'Failed to delete attachment.',
      },
      { status: 500 }
    );
  }
}
