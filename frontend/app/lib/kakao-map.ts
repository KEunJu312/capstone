// Only the SDK members used by our place picker and activity detail.
export type MapPoint = { getLat(): number; getLng(): number };
export type KakaoMap = { setCenter(point: MapPoint): void };
export type KakaoMarker = { setMap(map: KakaoMap | null): void; setPosition(point: MapPoint): void };
export type PlaceResult = { id: string; place_name: string; road_address_name?: string; address_name: string; x: string; y: string };
type Address = { address_name: string; x: string; y: string; road_address?: { address_name: string }; address?: { address_name: string } };
type Kakao = { maps: {
  load(callback: () => void): void;
  LatLng: new (latitude: number, longitude: number) => MapPoint;
  Map: new (container: HTMLElement, options: { center: MapPoint; level: number }) => KakaoMap;
  Marker: new (options: { position: MapPoint; map?: KakaoMap }) => KakaoMarker;
  event: { addListener(map: KakaoMap, event: "click", callback: (event: { latLng: MapPoint }) => void): void };
  services: {
    Status: { OK: string };
    Places: new () => { keywordSearch(query: string, callback: (places: PlaceResult[], status: string) => void): void };
    Geocoder: new () => {
      coord2Address(longitude: number, latitude: number, callback: (addresses: Address[], status: string) => void): void;
      addressSearch(query: string, callback: (addresses: Address[], status: string) => void): void;
    };
  };
} };
declare global { interface Window { kakao?: Kakao } }
