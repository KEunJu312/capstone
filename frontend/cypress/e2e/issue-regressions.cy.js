const appUrl = new URL(Cypress.config("baseUrl"));
const apiUrl = `${appUrl.protocol}//${appUrl.hostname}:8000`;

function makeToken(userId) {
  const payload = btoa(JSON.stringify({ sub: userId })).replace(/=+$/, "");
  return `e30.${payload}.cypress`;
}

describe("AWS issue regression checks", () => {
  beforeEach(() => {
    cy.intercept(
      { method: /^(POST|PUT|PATCH|DELETE)$/i, url: `${apiUrl}/**` },
      (request) => {
        throw new Error(`Blocked mutating request during read-only regression test: ${request.method} ${request.url}`);
      },
    );
  });

  it("#85 backend service health and #87 seeded regions are available", () => {
    cy.request(`${apiUrl}/`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.message).to.contain("정상 동작");
    });

    cy.request(`${apiUrl}/regions`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(Array.isArray(body) && body.length > 0).to.equal(true);
      expect(body).to.deep.include({ id: 1, name: "경기도 용인시 기흥구" });
    });
  });

  it("#87 signup renders the region returned by the live API", () => {
    cy.intercept("GET", `${apiUrl}/regions`).as("regions");
    cy.visit("/signup?provider=KAKAO&social_id=cypress-read-only&nickname=cy-test");
    cy.wait("@regions").its("response.statusCode").should("equal", 200);
    cy.get("select").should("contain", "경기도 용인시 기흥구");
  });

  it("#88 home mascot displays the energy reported by the live API", () => {
    cy.request(`${apiUrl}/community/dragon-status`).then(({ status, body }) => {
      expect(status).to.equal(200);
      expect(body.current_dragon_point).to.be.a("number");

      cy.visit("/");
      cy.contains(
        `현재 에너지 ${body.current_dragon_point.toLocaleString()} P`,
        { timeout: 15000 },
      ).should("be.visible");
    });
  });

  it("#84 volunteer detail loads its live activity and Kakao map without applying", () => {
    cy.intercept("GET", `${apiUrl}/volunteers/1`).as("volunteer");
    cy.visit("/volunteers/1?id=1", {
      onBeforeLoad(window) {
        window.localStorage.setItem("token", makeToken(999999));
      },
    });

    cy.wait("@volunteer").its("response.statusCode").should("equal", 200);
    cy.get("#kakao-map", { timeout: 30000 }).should("be.visible");
    cy.window({ timeout: 30000 }).should((window) => {
      expect(window).to.have.nested.property("kakao.maps");
    });
    cy.get("#kakao-map").should(($map) => {
      expect($map.children().length).to.be.greaterThan(0);
      expect($map.text()).not.to.contain("지도를 불러오지 못했습니다");
    });
  });

  it("#89 successful shop purchase charges the exact price and refreshes the balance", () => {
    const product = {
      id: 9001,
      name: "Cypress 테스트 쿠폰",
      description: "회귀 테스트용 화면 데이터",
      price: 3000,
      category: "COUPON",
    };
    let currentBalance = 5000;

    cy.intercept("GET", `${apiUrl}/shop/products`, [product]);
    cy.intercept("GET", `${apiUrl}/users/me`, (request) => {
      request.reply({
        id: 999999,
        total_point: currentBalance,
        is_admin: false,
      });
    });
    cy.intercept("POST", `${apiUrl}/shop/products/9001/buy`, (request) => {
      expect(request.headers.authorization).to.contain("Bearer");
      currentBalance -= product.price;
      request.reply({ statusCode: 200, body: { message: "성공적으로 교환되었습니다." } });
    }).as("purchase");

    cy.visit("/shop", {
      onBeforeLoad(window) {
        window.localStorage.setItem("token", makeToken(999999));
      },
    });

    cy.contains("5,000").should("be.visible");
    cy.contains("Cypress 테스트 쿠폰").should("be.visible");
    cy.contains("-2,000").should("not.exist");

    cy.on("window:confirm", (message) => {
      expect(message).to.contain("차감 포인트: 3000P");
      return true;
    });
    cy.contains("button", "교환").click();
    cy.wait("@purchase").its("response.statusCode").should("equal", 200);
    cy.contains("교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.").should("be.visible");
    cy.contains("2,000").should("be.visible");
    cy.contains("-2,000").should("not.exist");
  });

  it("#89 insufficient points show the API error without recording a purchase", () => {
    const product = {
      id: 9001,
      name: "Cypress 테스트 쿠폰",
      description: "회귀 테스트용 화면 데이터",
      price: 3000,
      category: "COUPON",
    };

    cy.intercept("GET", `${apiUrl}/shop/products`, [product]);
    cy.intercept("GET", `${apiUrl}/users/me`, {
      id: 999999,
      total_point: 2000,
      is_admin: false,
    });
    cy.intercept("POST", `${apiUrl}/shop/products/9001/buy`, {
      statusCode: 400,
      body: { detail: "포인트가 부족합니다." },
    }).as("purchase");

    cy.visit("/shop", {
      onBeforeLoad(window) {
        window.localStorage.setItem("token", makeToken(999999));
      },
    });

    cy.contains("2,000").should("be.visible");
    cy.contains("Cypress 테스트 쿠폰").should("be.visible");
    cy.contains("-2,000").should("not.exist");

    cy.on("window:confirm", (message) => {
      expect(message).to.contain("차감 포인트: 3000P");
      return true;
    });
    cy.contains("button", "교환").click();
    cy.wait("@purchase").its("response.statusCode").should("equal", 400);
    cy.contains("포인트가 부족합니다.").should("be.visible");
    cy.contains("2,000").should("be.visible");
  });

  it("#83 coupon barcode renders in my page", () => {
    const coupon = {
      id: 77,
      user_id: 999999,
      name: "Cypress 테스트 쿠폰",
      description: "회귀 테스트용 화면 데이터",
      price: 3000,
      created_at: "2026-10-13T00:00:00",
      is_used: false,
      total_amount: 3000,
      remaining_balance: 3000,
    };

    cy.intercept("GET", `${apiUrl}/users/me`, {
      id: 999999,
      nickname: "회귀테스트",
      total_point: 5000,
      is_admin: false,
    });
    cy.intercept("GET", `${apiUrl}/users/me/**`, []);
    cy.intercept("GET", `${apiUrl}/shop/my-coupons`, [coupon]);
    cy.visit("/mypage", {
      onBeforeLoad(window) {
        window.localStorage.setItem("token", makeToken(999999));
      },
    });

    cy.contains("내 쿠폰함").click();
    cy.contains("button", "바코드 열기").click();
    cy.get("svg").should("exist").and("contain.text", "CPN-999999-77");
    cy.contains("현재 남은 잔액").parent().should("contain", "3,000원");
  });
});
