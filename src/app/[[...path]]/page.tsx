import { MENU } from "@/lib/pages";

/** Every address is this one route: the shell in the layout reads it and shows the page. These are ready before they're asked for. */
export function generateStaticParams() {
  return [{ path: [] }, ...MENU.map(({ slug }) => ({ path: [slug] }))];
}

export default function Page() {
  return null;
}
