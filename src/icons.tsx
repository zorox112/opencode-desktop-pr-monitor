const paths = {
  pr: "M5 8v12M14 5h1a4 4 0 0 1 4 4v7M14 2l-3 3 3 3M5 2a3 3 0 1 0 .01 6A3 3 0 0 0 5 2ZM5 16a3 3 0 1 0 .01 6A3 3 0 0 0 5 16ZM19 16a3 3 0 1 0 .01 6A3 3 0 0 0 19 16Z",
  external: "M14 3h7v7m0-7L10 14M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
  conflict: "M10.3 4a2 2 0 0 1 3.4 0l8.1 14a2 2 0 0 1-1.7 3H3.9a2 2 0 0 1-1.7-3ZM12 9v5m0 3h.01",
  bad: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8.5 8.5l7 7m0-7-7 7",
  manual: "M7 10V7a5 5 0 0 1 10 0v3M6 10h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2ZM12 15v2",
  ok: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7.5 12l3 3 6-6",
  issues: "M6 4h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7l-5 4v-4a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3ZM12 8v3m0 3h.01",
  draft: "M3 21l1.3-5.3L16.8 3.2a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L8.3 19.7ZM14 6l4 4",
  review: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z",
  running: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
  unknown: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 12h8",
  spin: "M21.5 12A9.5 9.5 0 1 1 12 2.5",
  refresh: "M20 9a8.6 8.6 0 0 0-14.4-3L3 9m0-6v6h6m-5 6a8.6 8.6 0 0 0 14.4 3l2.6-3m0 6v-6h-6",
  close: "M6 6l12 12M6 18 18 6",
  up: "m6 15 6-6 6 6",
  down: "m6 9 6 6 6-6",
  spark: "M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v6m-3-3h6",
}
export function Icon(props: { name: keyof typeof paths; size?: number; spin?: boolean }) {
  return <svg aria-hidden="true" width={props.size ?? 15} height={props.size ?? 15} viewBox="0 0 24 24"
    classList={{ "prm-spin": props.spin }} fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linejoin="round" stroke-linecap="round"><path d={paths[props.name]} /></svg>
}
