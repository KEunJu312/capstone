import PostReactions from "./PostReactions";
export type NewsArticle = { id: number; title: string; description: string; link: string; source: string; published_at: string; region: string; like_count: number; dislike_count: number; comment_count: number; reaction: "LIKE" | "DISLIKE" | null };
export default function NewsPreview({ article }: { article: NewsArticle }) {
  return <div className="post-preview"><div className="post-preview-content">
    <span className="board-category news-region">{article.region}</span><h3>{article.title}</h3>
    <p className="post-preview-excerpt">{article.description}</p>
    <div className="post-preview-meta"><span>{article.source}</span><time dateTime={article.published_at}>{new Date(article.published_at).toLocaleDateString("ko-KR")}</time></div>
    <PostReactions comments={article.comment_count} likes={article.like_count} dislikes={article.dislike_count} />
  </div></div>;
}
