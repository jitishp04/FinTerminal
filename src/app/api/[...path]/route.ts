/** An API address that isn't one. Without this, the pages' route would answer it, with a page. */
export function GET() {
  return Response.json({ error: "There's no such address." }, { status: 404 });
}
