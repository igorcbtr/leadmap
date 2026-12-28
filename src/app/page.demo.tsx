import App from '@/components/App.tsx';
import { mapStyles } from '@/lib/public-config.ts';

export const dynamic = 'force-dynamic';

export default function Home() {
  return <App demo {...mapStyles()} />;
}
