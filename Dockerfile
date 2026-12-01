FROM nginx:alpine
COPY web/ /usr/share/nginx/html/
COPY railway-web.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
