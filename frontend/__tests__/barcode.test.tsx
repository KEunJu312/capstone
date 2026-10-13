import { render } from "@testing-library/react";
import Barcode from "react-barcode";

describe("모여용 바코드 컴포넌트", () => {
  test("교환용 식별값이 주어지면 바코드 SVG를 렌더링한다", () => {
    const { container } = render(
      <Barcode value="MOYEOYONG-TEST-001" />
    );

    expect(container.querySelector("svg")).not.toBeNull();
  });
});