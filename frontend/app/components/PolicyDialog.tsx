"use client";
import { policies } from "../lib/policies";
import PolicyContent from "./PolicyContent";
import Modal from "./Modal";

export default function PolicyDialog({ id, onClose }: { id: string; onClose: () => void }) {
  return <Modal title={policies.find(item => item.id === id)?.title || "약관 및 정책"} onClose={onClose} wide><PolicyContent id={id} /></Modal>;
}
