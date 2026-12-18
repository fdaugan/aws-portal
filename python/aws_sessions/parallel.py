"""Running AWS calls side by side."""

from __future__ import annotations

import threading
from collections.abc import Callable, Iterable
from typing import TypeVar

T = TypeVar("T")
R = TypeVar("R")


def parallel_map(fn: Callable[[T], R], items: Iterable[T], workers: int) -> list[R]:
    """`[fn(item) for item in items]` on up to `workers` threads, in order.

    The threads are daemon threads, unlike ThreadPoolExecutor's: stopping the server (Ctrl-C) does not wait
    for the AWS calls in flight. Once an item fails, no new one starts; the error of the first failing item,
    in the order of `items`, is raised.
    """
    items = list(items)
    results: list = [None] * len(items)
    errors: dict[int, BaseException] = {}
    lock = threading.Lock()
    pending = iter(range(len(items)))

    def work() -> None:
        while True:
            with lock:
                index = None if errors else next(pending, None)
            if index is None:
                return
            try:
                results[index] = fn(items[index])
            except BaseException as e:  # noqa: BLE001 - re-raised in the caller's thread
                with lock:
                    errors[index] = e
                return

    threads = [threading.Thread(target=work, daemon=True) for _ in range(min(max(workers, 1), len(items)))]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    if errors:
        raise errors[min(errors)]
    return results
