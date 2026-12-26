class WeatherError(Exception):
    """Error propio para fallos del proveedor meteorologico o datos invalidos."""


class ProviderRateLimitError(WeatherError):
    """El proveedor externo rechazó la solicitud por límite de uso."""

    def __init__(self, message, retry_after=None):
        super().__init__(message)
        self.retry_after = retry_after
