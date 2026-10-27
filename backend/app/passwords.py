import re

PASSWORD_MESSAGE = "비밀번호는 영문·숫자·특수문자를 모두 포함한 10~20자로 입력해 주세요. 공백과 한글은 사용할 수 없습니다."
PASSWORD_PATTERN = r"^(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9])[!-~]{10,20}$"


def validate_password(value: str) -> str:
    if not re.fullmatch(PASSWORD_PATTERN, value):
        raise ValueError(PASSWORD_MESSAGE)
    return value
