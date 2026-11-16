import SupportFrame from "../../../components/SupportFrame";
import { serviceHelp } from "../../../lib/service-help";

export default function CommunityGuideNotice() {
  return <SupportFrame title="[필독] 동네 소식 이용 안내" backHref="/support/notices">
    <article className="ui-panel support-article community-guide">
      <p>일상은 동네 이야기에서, 개선이 필요한 문제는 생활 의견에서, 지역 기사는 오늘의 뉴스에서 확인합니다.</p>
      <nav aria-label="이용 안내 목차">{serviceHelp.filter(topic => ["issue", "story", "news"].includes(topic.id)).map(topic => <a key={topic.id} href={`#${topic.id}`} className="account-text-link">{topic.title}</a>)}</nav>
      {serviceHelp.filter(topic => ["issue", "story", "news"].includes(topic.id)).map(topic => <section key={topic.id} id={topic.id}>
        <h2>{topic.heading}</h2><p>{topic.summary}</p>
        <ol>{topic.steps.map(step => <li key={step}>{step}</li>)}</ol>
        <p className="ui-description">{topic.note}</p>
      </section>)}
    </article>
  </SupportFrame>;
}
