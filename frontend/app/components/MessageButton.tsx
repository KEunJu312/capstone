"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import MessageComposer, { type MessageTarget } from "./MessageComposer";
import MessageIcon from "./MessageIcon";
import { useToast } from "./ToastContext";

export default function MessageButton({ target }: { target: MessageTarget }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { showToast } = useToast();
  return <>
    <button type="button" className="message-trigger account-text-link" aria-label={`${target.name}에게 쪽지`} onClick={() => {
      if (!localStorage.getItem("token")) { router.push("/login"); return; }
      setOpen(true);
    }}><MessageIcon /><span>쪽지</span></button>
    {open && <MessageComposer target={target} onClose={() => setOpen(false)} onSent={() => { setOpen(false); showToast("쪽지를 보냈습니다.", "success"); }} />}
  </>;
}
