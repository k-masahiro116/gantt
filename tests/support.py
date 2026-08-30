import app as app_module

TEST_CSRF = "csrf-test"
TEST_USER = {
    "id": "u1",
    "login": "alice",
    "name": "Alice",
    "active": True,
}


def with_user(payload, user=None):
    body = dict(payload)
    body["users"] = [dict(user or TEST_USER)]
    return body


def make_client(app_mod=None, user_id="u1"):
    module = app_mod or app_module
    module.app.secret_key = "test-secret"
    client = module.app.test_client()
    client.environ_base["HTTP_X_CSRFTOKEN"] = TEST_CSRF
    with client.session_transaction() as sess:
        if user_id:
            sess["user_id"] = user_id
        sess["csrf_token"] = TEST_CSRF
    return client
