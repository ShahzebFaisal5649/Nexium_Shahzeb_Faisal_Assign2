import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="wrap py-24 text-center">
      <p className="kicker mb-3">Error 404</p>
      <h1 className="h2">That page does not exist.</h1>
      <Link href="/" className="btn-primary mt-6">Back to the start</Link>
    </main>
  );
}
