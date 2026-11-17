import os
import time

import pytest

from streusel_convert.storage import delete_upload, sweep, upload_path

OLD = "11111111-1111-4111-8111-111111111111"
NEW = "22222222-2222-4222-8222-222222222222"


def test_upload_path_rejects_keys_outside_uploads(tmp_path):
    with pytest.raises(ValueError):
        upload_path(tmp_path, "../../etc/passwd")
    assert upload_path(tmp_path, f"uploads/{OLD}") == tmp_path / "uploads" / OLD


def test_delete_upload_is_idempotent(tmp_path):
    (tmp_path / "uploads").mkdir()
    (tmp_path / "uploads" / OLD).write_bytes(b"x")
    delete_upload(tmp_path, f"uploads/{OLD}")
    delete_upload(tmp_path, f"uploads/{OLD}")
    assert not (tmp_path / "uploads" / OLD).exists()


def test_sweep_removes_old_files_and_stale_parts(tmp_path):
    uploads = tmp_path / "uploads"
    uploads.mkdir()
    for name in (OLD, NEW, f"{OLD}.part"):
        (uploads / name).write_bytes(b"x")
    old = time.time() - 3601
    for name in (OLD, f"{OLD}.part"):
        os.utime(uploads / name, (old, old))

    assert sweep(tmp_path, 3600) == [f"uploads/{OLD}"]
    assert sorted(p.name for p in uploads.iterdir()) == [NEW]


def test_sweep_without_uploads_dir(tmp_path):
    assert sweep(tmp_path, 3600) == []
