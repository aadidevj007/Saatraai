from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user
from app.api.errors import ERROR_RESPONSES
from app.db.session import get_db
from app.models.identity import User
from app.schemas.auth import UserResponse, UserUpdateRequest

router = APIRouter(prefix="/users", tags=["users"])

CurrentUser = Annotated[User, Depends(get_current_user)]


@router.get(
    "/me",
    response_model=UserResponse,
    summary="Get the authenticated user",
    responses=ERROR_RESPONSES,
)
def read_current_user(current_user: CurrentUser) -> User:
    return current_user


@router.patch(
    "/me",
    response_model=UserResponse,
    summary="Update the authenticated user's profile",
    responses=ERROR_RESPONSES,
)
def update_current_user(
    payload: UserUpdateRequest,
    current_user: CurrentUser,
    db: Session = Depends(get_db),
) -> User:
    current_user.display_name = payload.display_name
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user
