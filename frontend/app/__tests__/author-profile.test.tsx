import { fireEvent, render, screen } from "@testing-library/react";
import AuthorProfile from "../components/AuthorProfile";

it("사진과 닉네임을 표시하고 이미지 실패 시 모여용 기본 아이콘으로 바꾼다", () => {
  const path = "/uploads/profile_" + "a".repeat(32) + ".png";
  const { rerender } = render(<AuthorProfile nickname="프로필이웃" photo={path} />);
  const group = screen.getByRole('group', {name:'작성자'});
  expect(group).toHaveTextContent('프로필이웃');
  const image = screen.getByRole('img', {name:'프로필 사진'});
  expect(image).toHaveAttribute('src',expect.stringContaining(path));
  expect(image).toHaveAttribute('width','40');
  fireEvent.error(image);
  expect(screen.queryByRole('img', {name:'프로필 사진'})).not.toBeInTheDocument();
  expect(group.querySelector('.ui-icon-brand')).toHaveAttribute('aria-hidden', 'true');
  expect(group.querySelector('.ui-icon-brand img')).toHaveAttribute('src', expect.stringContaining('profile-borderless.png'));
  rerender(<AuthorProfile nickname="프로필이웃" photo={"/uploads/profile_"+"b".repeat(32)+".jpg"} />);
  expect(screen.getByRole('img',{name:'프로필 사진'})).toBeInTheDocument();
});

it.each([null, 'https://other.example/profile.png', '/uploads/missions/private.png'])("사진 %s는 기본 아이콘으로 처리하고 이메일을 대체 이름으로 쓰지 않는다", photo => {
  render(<AuthorProfile nickname={null} photo={photo} label="주최자" />);
  const group=screen.getByRole('group',{name:'주최자'});
  expect(group).toHaveTextContent('동네 이웃');
  expect(screen.queryByRole('img', {name:'프로필 사진'})).not.toBeInTheDocument();
  expect(group.querySelector('.ui-icon-brand')).toHaveAttribute('aria-hidden', 'true');
});
