export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <main data-narrow className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-6 py-16">{children}</main>;
}
