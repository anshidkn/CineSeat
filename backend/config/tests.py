from unittest.mock import patch

from django.db import OperationalError
from django.test import SimpleTestCase, TestCase
from django.urls import reverse


class HealthDatabaseTests(TestCase):
    def test_ready_when_postgresql_responds(self):
        response = self.client.get(reverse("health"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "database": "ok"})


class HealthUnavailableTests(SimpleTestCase):
    @patch("config.views.connection")
    def test_unavailable_when_database_cannot_be_reached(self, database):
        database.cursor.side_effect = OperationalError

        response = self.client.get(reverse("health"))

        database.cursor.assert_called_once()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json(), {"status": "unavailable", "database": "unavailable"}
        )
