import { connection, NextRequest, NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/dashboard-service';

export async function GET(request: NextRequest) {
  await connection();
  try {
    const sp = request.nextUrl.searchParams;
    const search = sp.get('search') ?? undefined;
    const serviceCode = sp.get('service') ?? undefined;
    const providerIdRaw = sp.get('providerId');
    const pageRaw = sp.get('page');
    const pageSizeRaw = sp.get('pageSize');

    const providerId = providerIdRaw ? Number(providerIdRaw) : undefined;
    const page = pageRaw ? Number(pageRaw) : 1;
    const pageSize = pageSizeRaw ? Number(pageSizeRaw) : 5;

    const data = await getDashboardData({
      search,
      serviceCode,
      providerId: providerId && Number.isInteger(providerId) ? providerId : undefined,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 5,
    });

    return NextResponse.json(
      { ok: true, ...data },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Dashboard fetch error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to load dashboard data.' },
      { status: 500 }
    );
  }
}
