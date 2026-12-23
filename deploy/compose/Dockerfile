FROM node:24.22.3-bookworm-slim
ARG DSH_VERSION=0.3.0-rc.4
ARG PNPM_VERSION=11.28.5
RUN apt-get update \
    && apt-get install -y --no-install-recommends bash ca-certificates git openssh-client \
    && rm -rf /var/lib/apt/lists/* \
    && npm install --global --no-audit --no-fund "@deepseek-ai/dsh@${DSH_VERSION}" "pnpm@${PNPM_VERSION}" \
    && dsh --version \
    && install -d -o node -g node /var/lib/dsh /workspace /plugin-input
WORKDIR /workspace
ENV DSH_HOME=/var/lib/dsh
COPY --chmod=755 entrypoint.sh /opt/dsh-compose/entrypoint.sh
COPY runtime.mjs /opt/dsh-compose/runtime.mjs
USER node
ENTRYPOINT ["/opt/dsh-compose/entrypoint.sh"]
