import JoinClient from "./JoinClient";

// Required for static export (Tauri/Capacitor bundles): Next demands at
// least one pre-rendered path for dynamic routes. Real invite codes keep
// resolving on the live web app; the placeholder below just renders the
// invalid-invite error card if ever opened directly.
// (No `dynamicParams = false` here on purpose — the served web build must
// keep rendering arbitrary invite codes on demand.)
export function generateStaticParams() {
  return [{ code: "invite" }];
}

export default function JoinPage({ params }: { params: { code?: string } }) {
  return <JoinClient code={params?.code} />;
}
