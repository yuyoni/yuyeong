'use client';

import dynamic from 'next/dynamic';

const App = dynamic(() => import('@/src/App'), {
  ssr: false,
  loading: () => (
    <main className="fixed inset-0 grid place-items-center bg-abyss">
      <h1 className="text-display font-extrabold tracking-[0.3em] text-foam">유영</h1>
    </main>
  ),
});

export default function Page() {
  return <App />;
}
