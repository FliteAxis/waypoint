"""Small desktop controller. The trainer itself runs in the default browser."""

import threading
import tkinter as tk
import webbrowser
from tkinter import ttk

URL = "http://127.0.0.1:8430/"


def run(server):
    window = tk.Tk()
    window.title("Waypoint GNS Trainer")
    window.resizable(False, False)
    body = ttk.Frame(window, padding=22)
    body.pack(fill="both")
    top = tk.Canvas(body, width=380, height=82, bg="#101b27", highlightthickness=0)
    top.pack(fill="x")
    top.create_polygon(38, 16, 61, 64, 38, 52, 15, 64, fill="#64dcd4")
    top.create_polygon(38, 31, 47, 51, 38, 46, 29, 51, fill="#12303a")
    top.create_text(
        79,
        30,
        text="Waypoint",
        font=("Helvetica", 22, "bold"),
        anchor="w",
        fill="#f2f8ff",
    )
    top.create_text(
        80,
        56,
        text="GNS 430W   /   530W     •     TRAINING ONLY",
        font=("Helvetica", 11, "bold"),
        anchor="w",
        fill="#90bac7",
    )
    ttk.Label(body, text="Local server   •   " + URL, padding=(0, 18, 0, 6)).pack(
        anchor="w"
    )
    info = tk.StringVar()
    ttk.Label(body, textvariable=info, justify="left", wraplength=372).pack(anchor="w")
    ttk.Separator(body).pack(fill="x", pady=16)
    ttk.Label(
        body,
        text="Keep this window open while you practice.\nQuit stops the local server and downloads.",
    ).pack(anchor="w")
    actions = ttk.Frame(body, padding=(0, 16, 0, 0))
    actions.pack(fill="x")

    def launch():
        webbrowser.open(URL, new=2)

    def status():
        state = server.status()
        ready = state["nav"] and state["procedures"]
        nav = "Navigation data available" if ready else "Waiting for navigation data"
        terrain = (
            "Base elevation grid installed"
            if state["terrain"]
            else "Base elevation grid pending"
        )
        jobs = state["updates"].values()
        if "checking" in jobs:
            check = "Checking FAA and USGS data…"
        elif "incomplete" in jobs:
            check = "Some updates failed. Check FAA data in the trainer."
        else:
            check = "Review layer dates in the trainer."
        info.set(f"{nav}\n{terrain}\n{check}")
        window.after(1500, status)

    ttk.Button(actions, text="Open trainer", command=launch, default="active").pack(
        side="left"
    )
    ttk.Button(actions, text="Quit", command=window.destroy).pack(side="right")
    window.bind("<Return>", lambda event: launch())
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        status()
        window.after(250, launch)
        window.mainloop()
    finally:
        server.shutdown()
        worker.join()
