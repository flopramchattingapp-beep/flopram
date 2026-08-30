import Logo from "@/components/Logo";

export default function Loading() {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-gray-950 gap-4">
      <Logo size="lg" />
      <span className="text-white text-2xl font-semibold tracking-tight">Flopram</span>
      <div className="flex gap-1.5">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce" />
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:150ms]" />
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-bounce [animation-delay:300ms]" />
      </div>
    </div>
  );
}
