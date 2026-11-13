import { fireEvent, render, screen } from "@testing-library/react";
import ActionButton from "../components/ActionButton";

it.each(["isDisabled", "isLoading"] as const)("Astryx %s blocks native submit and click", state => {
  const submit = jest.fn(), click = jest.fn();
  render(<form onSubmit={event => { event.preventDefault(); submit(); }}><ActionButton label="저장" type="submit" {...{ [state]: true }} onClick={click} /></form>);
  const button = screen.getByRole("button", { name: "저장" });
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(click).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
});

it("Astryx submit preserves the existing form handler", () => {
  const submit = jest.fn();
  render(<form onSubmit={event => { event.preventDefault(); submit(); }}><ActionButton label="저장" type="submit" /></form>);
  fireEvent.click(screen.getByRole("button", { name: "저장" }));
  expect(submit).toHaveBeenCalledTimes(1);
});
