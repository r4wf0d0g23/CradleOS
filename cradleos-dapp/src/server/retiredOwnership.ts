export function retiredOwnership() {
  return Response.json(
    { cycle: 8, status: 'unavailable', error: 'Cycle 7 ownership index retired' },
    { status: 410, headers: { 'Cache-Control': 'no-store' } },
  );
}
