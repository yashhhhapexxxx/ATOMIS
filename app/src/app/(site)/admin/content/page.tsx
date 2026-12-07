import ContentEditor from "./ContentEditor";

export const metadata = {
  title: "Homepage content · Atomis Markets",
};

export default function AdminContentPage() {
  return (
    <div className="space-y-6 max-w-5xl">
      <section>
        <div className="eyebrow">Backend</div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight mt-2">Homepage content</h1>
        <p className="text-muted mt-2 max-w-3xl">
          Edit the headline, subcopy and hero sequence without touching the React component.
          The homepage reads this from the content API on the server.
        </p>
      </section>
      <ContentEditor />
    </div>
  );
}
