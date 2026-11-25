# One-command environment setup:  make setup
# Needs Python 3.10+. Use a different interpreter with:  make setup PYTHON=python3.12

PYTHON ?= python3
VENV   := .venv
BIN    := $(VENV)/bin
STAMP  := $(VENV)/.installed

.DEFAULT_GOAL := help
.PHONY: help setup test notebook site clean

help:  ## List the available targets
	@grep -E '^[a-z]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  make %-9s %s\n", $$1, $$2}'

setup: $(STAMP)  ## Create .venv and install requirements.txt (re-runs when requirements.txt changes)

$(STAMP): requirements.txt
	@$(PYTHON) -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else "Python 3.10+ required, found " + sys.version.split()[0])'
	test -x $(BIN)/python || $(PYTHON) -m venv $(VENV)
	$(BIN)/python -m pip install --upgrade pip
	$(BIN)/python -m pip install -r requirements.txt
	@touch $@
	@echo "Ready. Run: make notebook"

test: setup  ## Test the haav package (prop_motor_battery/tests)
	$(BIN)/python -m pytest -q prop_motor_battery/tests

notebook: setup  ## Open the notebooks in JupyterLab (notebooks/ behind each page of the site, willmarley, hump)
	$(BIN)/jupyter lab --notebook-dir=prop_motor_battery prop_motor_battery/notebooks/motor.ipynb

site:  ## Run the site (Next.js, http://localhost:3000); it runs the haav package in the browser
	cd prop_motor_battery/models && npm install && npm run dev

clean:  ## Delete .venv
	rm -rf $(VENV)
