import SeedIcon from "./SeedIcon";

export default function PostReactions({ likes = 0, comments = 0 }: { likes?: number; comments?: number }) {
  return (
    <span className="reaction-counts" role="img" aria-label={`댓글 ${comments}개, 좋아요 ${likes}개`}>
      <span className="reaction-comments"><SeedIcon name="chatting" />{comments}</span>
      <span className="reaction-likes"><SeedIcon name="heart" />{likes}</span>
    </span>
  );
}
