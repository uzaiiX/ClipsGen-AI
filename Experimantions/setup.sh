#!/bin/bash

# Clips AI Setup Script
# This script helps install dependencies for Clips AI experiment

echo "=========================================="
echo "Clips AI Setup Script"
echo "=========================================="
echo ""

# Check Python version
echo "Checking Python version..."
python3 --version || { echo "Python 3 is required but not found. Please install Python 3.8+"; exit 1; }

# Create virtual environment (recommended)
echo ""
echo "Creating virtual environment..."
python3 -m venv venv

# Activate virtual environment
echo "Activating virtual environment..."
source venv/bin/activate

# Install Python packages
echo ""
echo "Installing Python packages..."
pip install --upgrade pip
pip install -r requirements.txt

echo ""
echo "=========================================="
echo "Run the experiment!"
echo "=========================================="
echo ""
echo "Next steps:"
echo "1. Update VIDEO_PATH in experiment.py"
echo ""
echo "2. Run the experiment:"
echo "   source venv/bin/activate"
echo "   python experiment.py"
echo ""

