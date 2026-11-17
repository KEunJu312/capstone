export async function currentPosition(onMeasured?: (position: GeolocationPosition, highAccuracy: boolean) => Promise<void>): Promise<GeolocationPosition> {
  if (!window.isSecureContext) throw new Error("현재 위치는 HTTPS 또는 localhost에서만 사용할 수 있습니다. HTTP 접속에서는 조회 지역을 직접 선택해 주세요. 거주 인증은 HTTPS 연결이 필요합니다.");
  if (!navigator.geolocation) throw new Error("현재 위치를 지원하지 않는 브라우저입니다.");
  const read = (enableHighAccuracy: boolean) => new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy, maximumAge: 0, timeout: 15000 });
  });
  try {
    try {
      const position = await read(true);
      await onMeasured?.(position, true);
      if (position.coords.accuracy <= 500) return position;
    } catch (error) {
      const code = (error as GeolocationPositionError).code;
      if (code !== 2 && code !== 3) throw error;
    }
    // Let desktops try a lower-power fix too, but keep the same accuracy requirement.
    const retry = await read(false);
    await onMeasured?.(retry, false);
    if (retry.coords.accuracy <= 500) return retry;
    throw new Error("위치 오차가 500m를 넘습니다. 컴퓨터·브라우저의 위치 기능과 Wi-Fi를 확인하거나, 같은 장소에서 위치 수신이 가능한 휴대폰으로 인증해 주세요.");
  } catch (error) {
    const code = (error as GeolocationPositionError).code;
    if (code === 1) throw new Error("브라우저와 기기 설정에서 이 사이트의 위치 접근을 허용한 뒤 다시 시도해 주세요.");
    if (code === 2 || code === 3) throw new Error("현재 위치를 수신하지 못했습니다. 기기의 위치 서비스와 브라우저의 위치 권한을 확인해 주세요. 앱 안에서 열었다면 Safari 또는 Chrome에서 다시 시도해 주세요. PC에서는 같은 장소에서 위치 기능을 켠 휴대폰으로 인증할 수 있습니다.");
    throw error;
  }
}
