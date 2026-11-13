import ServiceIcon from "./ServiceIcon";

export default function PostReactions({ likes = 0, comments = 0 }: { likes?: number; comments?: number }) {
  return (
    <span className="reaction-counts" role="img" aria-label={`댓글 ${comments}개, 좋아요 ${likes}개`}>
      <span className="reaction-comments"><ServiceIcon name="chatting" />{comments}</span>
      <span className="reaction-likes"><ServiceIcon name="heart" />{likes}</span>
    </span>
  );
}
