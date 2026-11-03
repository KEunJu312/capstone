import SeedIcon from "./SeedIcon";

export default function PostReactions({ likes = 0, comments = 0, dislikes }: { likes?: number; comments?: number; dislikes?: number }) {
  return (
    <span className="reaction-counts" role="img" aria-label={`댓글 ${comments}개, 좋아요 ${likes}개${dislikes === undefined ? "" : `, 싫어요 ${dislikes}개`}`}>
      <span className="reaction-comments"><SeedIcon name="chatting" />{comments}</span>
      <span className="reaction-likes"><SeedIcon name="heart" />{likes}</span>
      {dislikes !== undefined && <span className="reaction-comments"><span aria-hidden="true">👎</span>{dislikes}</span>}
    </span>
  );
}
