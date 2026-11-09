import Image from "next/image";
import type { ReactNode } from "react";
import PostReactions from "./PostReactions";

export type PreviewPost = { title: string; content: string; created_at: string; image_url?: string | null; author_nickname?: string; like_count?: number; comment_count?: number };
export const postImageUrl = (path: string) => /^https?:\/\//.test(path) ? path : `${process.env.NEXT_PUBLIC_API_URL}${path}`;

export default function PostPreview({ post, region, showAuthor = false, children }: { post: PreviewPost; region: string; showAuthor?: boolean; children?: ReactNode }) {
  const date = new Date(/Z$|[+-]\d{2}:\d{2}$/.test(post.created_at) ? post.created_at : post.created_at + "Z");
  return <div className="post-preview">
    <div className="post-preview-content">
      <div className="post-preview-headline">{children}<h3>{post.title}</h3></div>
      <p className="post-preview-excerpt">{post.content}</p>
      <div className="post-preview-footer">
        <div className="post-preview-meta"><span>{region}</span>{showAuthor && <span>{post.author_nickname || "동네 이웃"}</span>}<time dateTime={post.created_at}>{date.toLocaleDateString("ko-KR")}</time></div>
        <PostReactions comments={post.comment_count} likes={post.like_count} />
      </div>
    </div>
    {post.image_url && <Image unoptimized width={112} height={112} className="post-preview-image" src={postImageUrl(post.image_url)} alt={`${post.title} 첨부 사진`} loading="lazy" />}
  </div>;
}
