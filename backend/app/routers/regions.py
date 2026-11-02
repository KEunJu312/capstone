"""Resolve browser coordinates without exposing the Kakao REST key."""
import os
import requests
from fastapi import APIRouter, HTTPException, Query

router = APIRouter(prefix="/regions", tags=["Regions"])


@router.get("/location")
def locate_region(latitude: float = Query(ge=-90, le=90), longitude: float = Query(ge=-180, le=180), diagnostic: bool = False):
    key = os.getenv("KAKAO_REST_API_KEY")
    if not key:
        raise HTTPException(503, "현재 위치 서비스가 설정되지 않았습니다. 지역을 직접 선택해 주세요.")
    try:
        response = requests.get("https://dapi.kakao.com/v2/local/geo/coord2regioncode.json",
                                params={"x": longitude, "y": latitude},
                                headers={"Authorization": f"KakaoAK {key}"}, timeout=(3, 5))
        if response.status_code in (401, 403):
            raise HTTPException(503, "현재 위치 서비스의 API 키 또는 사용 권한을 확인해 주세요. 지역을 직접 선택해 주세요.")
        response.raise_for_status()
        documents = response.json()["documents"]
        if not isinstance(documents, list):
            raise ValueError("Invalid location response")
        address = next(item for item in documents if isinstance(item, dict) and item.get("region_type") == "H")
        region_name = address["region_2depth_name"]
        if not isinstance(region_name, str) or not region_name.strip():
            raise ValueError("Invalid region name")
        parts = region_name.split()
        supported = len(parts) == 2 and parts[0] == "용인시" and parts[1] in ("기흥구", "수지구", "처인구")
        if diagnostic:
            province = address.get("region_1depth_name", "")
            if not isinstance(province, str):
                raise ValueError("Invalid province name")
            return {"region_name": " ".join(filter(None, (province.strip(), region_name.strip()))), "supported": supported}
        if not supported:
            raise HTTPException(400, "현재 용인시 지역만 지원합니다. 지역을 직접 선택해 주세요.")
        return {"district": parts[1]}
    except HTTPException:
        raise
    except (requests.RequestException, ValueError, KeyError, TypeError, StopIteration):
        raise HTTPException(502, "현재 위치를 확인하지 못했습니다. 지역을 직접 선택해 주세요.") from None
