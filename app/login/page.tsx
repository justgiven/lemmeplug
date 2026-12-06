import { LoginForm } from './LoginForm';
export default async function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1>Sign in or create an account</h1>
      <p className="sub">No password needed. We send a one-time code to your phone.</p>
      <LoginForm next={next || '/'} />
    </>
  );
}
