#!/bin/bash

source "./prod.env"

curl -O -L --user "${PIPELINE_AUTH}" https://api.bitbucket.org/2.0/repositories/ufwebservices/gc-admin/downloads/package.tar.gz