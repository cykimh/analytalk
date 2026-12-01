// 관리자 코드 세션에게만 보이는 작은 링크(v3.5). 홈(/)과 업로드(/new)의 맨 아래에 둔다. 보일지는 서버가 정한다(currentViewer().admin)
import Link from "next/link";
import { cn } from "@/lib/utils";

export function AdminLink({ className }: { className?: string }) {
  return (
    <Link
      href="/admin"
      className={cn("inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-4", className)}
    >
      관리자 화면
    </Link>
  );
}
